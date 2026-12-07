// @ts-check
// Settings › Teams: the agent teams there are, in rows that wrap, and the one picked, to change (js/teamform.js). A team
// is a set of roles and belongs to no workspace; it's picked when a run starts (js/teamstart.js).

import { on, EVENTS } from '../store.js';
import { escapeHtml, ICONS } from '../ui.js';
import { targetOf } from '../dom.js';
import { teams, loadTeams } from '../teamstate.js';
import { editTeam, isEditing, editedId, hasChanges, stopEditing, drawForm, inputForm, clickForm, refreshModels, mayRedraw } from '../teamform.js';
import { agentBadge, iconHtml, TEAM_ICON } from '../teamviews.js';
import { savedGoals, loadSavedGoals, deleteSavedGoal } from '../savedgoals.js';
import { savedGoalsHtml, savedGoalsClick, deleteClicked, isRenaming, savedGoalsTyped, NAME_FIELD } from '../savedgoalslist.js';
import { confirmDialog } from '../dialogs.js';
import { showToast, TOAST } from '../toasts.js';
import { SECTION, body, redrawIfShowing } from './page.js';

/** The section's own part of the page. */
const ROOT = '.set-teams';
/** Where the picked team's form is drawn. */
const FORM_PLACE = '.tm-form-place';

/** The team shown last, picked again after a save. */
let lastId = '';

/** A team to pick. @param {import('../teamstate.js').TeamDefinition} t */
const teamHtml = t => `<button class="tm-def${t.id === editedId() ? ' on' : ''}" data-tm-edit="${escapeHtml(t.id)}" title="Edit ${escapeHtml(t.name)}">${iconHtml(TEAM_ICON, 'tm-team-ic')}<span class="tm-def-name">${escapeHtml(t.name)}</span><span class="tm-sqs">${t.members.map(m => agentBadge(m.agent)).join('')}</span></button>`;

/**
 * A team is always being shown: the one being made or changed, else the one shown last, else the first. None until the
 * host's teams are in, so the first thing shown isn't a new team.
 */
function pickOne() {
  if (isEditing() || !teams.loaded) return;
  editTeam(teams.list.some(t => t.id === lastId) ? lastId : teams.list[0]?.id ?? '');
}

/** The form of the picked team, in its place. @param {ParentNode} root */
function drawPicked(root) {
  const place = /** @type {HTMLElement | null} */ (root.querySelector(FORM_PLACE));
  if (!place) return;
  pickOne();
  lastId = editedId() ?? lastId;
  drawForm(place);
}

/** The teams and the saved goals under them. */
function loadAll() {
  loadTeams();
  loadSavedGoals();
}

/** The note when a saved goal couldn't be changed. @param {string} why */
const failed = why => showToast({ text: `Couldn't change the saved goal: ${why}`, state: TOAST.failed });

/** Asks, then deletes the saved goal whose Delete was clicked. @param {string} id */
async function confirmDelete(id) {
  const goal = savedGoals.list.find(g => g.id === id);
  if (!goal || !await confirmDialog({ title: `Delete ${goal.name}?`, body: 'Runs started from it keep going.', confirm: 'Delete goal' })) return;
  deleteSavedGoal(id).catch(e => failed(e.message));
}

/** @type {import('./page.js').Section} */
const TEAMS = {
  id: SECTION.teams,
  label: 'Teams', icon: TEAM_ICON,
  html() {
    pickOne();
    return `<div class="set-teams"><p class="set-desc">A team is a set of roles. You pick one when a run starts.</p>
      <div class="tm-team-list">${teams.list.map(teamHtml).join('')}<button class="tm-add-member" data-tm-edit="">${ICONS.plus}New team</button></div>
      ${savedGoalsHtml(savedGoals.list, teams.list)}
      <div class="tm-form-place"></div></div>`;
  },
  refresh: loadAll,
  opened: loadAll,
  drawn(root) {
    drawPicked(root);
    /** @type {HTMLInputElement | null} */ (root.querySelector(NAME_FIELD))?.select();
  },
  click(e) {
    const target = targetOf(e);
    if (!target.closest(ROOT)) return false;
    const redraw = () => redrawIfShowing(SECTION.teams);
    const goalId = deleteClicked(target);
    if (goalId) void confirmDelete(goalId);
    if (goalId || savedGoalsClick(target, { redraw, failed })) return true;
    const pick = /** @type {HTMLElement | null} */ (target.closest('.tm-team-list [data-tm-edit]'));
    if (pick) {
      editTeam(pick.dataset.tmEdit ?? '');
      redrawIfShowing(SECTION.teams);
      return true;
    }
    clickForm(target).then(changed => { if (changed) redrawIfShowing(SECTION.teams); });
    return true;
  },
  input(e) {
    const field = targetOf(e);
    if (field.matches(NAME_FIELD)) savedGoalsTyped(/** @type {HTMLInputElement} */ (field).value);
    else if (field.closest(ROOT)) inputForm(field);
  },
  change(e) {
    if (!targetOf(e).closest(ROOT)) return false;
    inputForm(targetOf(e));
    return true;
  },
};

// The teams changed on the host (one saved or deleted here, or by another window): the team shown is read again as
// it's saved now, unless it has changes of its own, which stay (and aren't drawn over while one is being typed in).
// The saved goals came or changed: the list is drawn again, unless a name is being typed.
on(EVENTS.savedGoals, () => {
  if (!isRenaming() && body.querySelector(ROOT)) redrawIfShowing(SECTION.teams);
});
on(EVENTS.teams, () => {
  if (!hasChanges()) stopEditing(); // also while another section shows: it's read anew when this one opens
  const root = body.querySelector(ROOT);
  if (!root || !mayRedraw(root.contains(document.activeElement))) return;
  redrawIfShowing(SECTION.teams);
});
// Codex's models came in: the team shown lists them in place, so nothing typed or open is drawn over.
on(EVENTS.planChanged, () => {
  const place = /** @type {HTMLElement | null} */ (body.querySelector(FORM_PLACE));
  if (place && isEditing()) refreshModels(place);
});

export default TEAMS;
