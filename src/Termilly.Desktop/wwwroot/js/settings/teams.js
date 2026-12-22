// @ts-check
// Settings › Teams: two tabs. Teams shows the team picked, to change (js/teamstab.js); Team members shows the saved
// members a team is made of, each changed once for every team it's in (js/memberstab.js). A team belongs to no
// workspace; it's picked when a run starts (js/teamstart.js). Leaving a tab, a team or a member with changes that
// aren't saved asks first (js/teamswitch.js).

import { on, EVENTS } from '../store.js';
import { targetOf } from '../dom.js';
import { loadTeams } from '../teamstate.js';
import { codexModels } from '../codexmodels.js';
import { hasChanges, stopEditing, editTeam, mayRedraw } from '../teamform.js';
import { memberHasChanges, rereadMember, mayRedrawMember, editMember, shownMember } from '../memberform.js';
import { mayLeave, TEAM_DRAFT, MEMBER_DRAFT } from '../teamswitch.js';
import { TEAM_ICON } from '../teamviews.js';
import { savedGoals, loadSavedGoals, deleteSavedGoal } from '../savedgoals.js';
import { savedGoalsClick, deleteClicked, isRenaming, savedGoalsTyped, NAME_FIELD } from '../savedgoalslist.js';
import { confirmDialog } from '../dialogs.js';
import { showToast, TOAST } from '../toasts.js';
import { tabsHtml, openTab, setTab, TEAMS_TAB } from '../teamtabs.js';
import { teamsTabHtml, drawTeamsTab, clickTeamsTab, typedInTeamsTab, askNewTeam } from '../teamstab.js';
import { membersTabHtml, drawMembersTab, clickMembersTab, typedInMembersTab, openNewMenu } from '../memberstab.js';
import { SECTION, body, redrawIfShowing } from './page.js';

/** The section's own part of the page. */
const ROOT = '.set-teams';

const redrawTeams = () => redrawIfShowing(SECTION.teams);

/** Drops what wasn't saved on a tab that's left: Don't save was picked, or there was nothing. @param {string} tab */
function dropDraft(tab) {
  if (tab === TEAMS_TAB.teams) stopEditing(); // the team shown last is picked again (js/teamstab.js)
  else editMember(shownMember()?.id || null);
}

/**
 * Opens a tab once what's shown on this one may go, then does `then` there.
 * @param {string} tab
 * @param {() => void} [then]
 */
async function showTab(tab, then = () => {}) {
  if (tab !== openTab()) {
    if (!await mayLeave(openTab() === TEAMS_TAB.teams ? TEAM_DRAFT : MEMBER_DRAFT)) return;
    dropDraft(openTab());
    setTab(tab);
  }
  then();
  redrawTeams();
}

/** What the Teams tab asks of the page. */
const TEAMS_PAGE = Object.freeze({ redraw: redrawTeams, editMember: (/** @type {string} */ id) => void showTab(TEAMS_TAB.members, () => editMember(id)) });
/** What the Team members tab asks of the page. */
const MEMBERS_PAGE = Object.freeze({
  redraw: redrawTeams,
  showTeam: (/** @type {string} */ id) => void showTab(TEAMS_TAB.teams, () => {
    stopEditing();
    editTeam(id);
  }),
});

/** New team or New member, as the open tab has it. @param {HTMLElement} button */
async function make(button) {
  if (openTab() === TEAMS_TAB.members) return openNewMenu(button, redrawTeams);
  if (!await mayLeave(TEAM_DRAFT)) return;
  stopEditing();
  await askNewTeam(redrawTeams);
}

/** The teams, the members and the saved goals. */
function loadAll() {
  loadTeams();
  loadSavedGoals();
  codexModels(); // asked now, so Codex's models are in by the time a member's list opens
}

/** The note when a saved goal couldn't be changed. @param {string} why */
const failed = why => showToast({ text: `Couldn't change the saved goal: ${why}`, state: TOAST.failed });

/** Asks, then deletes the saved goal whose Delete was clicked. @param {string} id */
async function confirmDelete(id) {
  const goal = savedGoals.list.find(g => g.id === id);
  if (!goal || !await confirmDialog({ title: `Delete ${goal.name}?`, body: 'Runs started from it keep going.', confirm: 'Delete goal' })) return;
  deleteSavedGoal(id).catch(e => failed(e.message));
}

/** A click on the Teams tab: a saved goal's, else the team's. @param {HTMLElement} target */
function clickTeams(target) {
  const goalId = deleteClicked(target);
  if (goalId) void confirmDelete(goalId);
  else if (!savedGoalsClick(target, { redraw: redrawTeams, failed })) clickTeamsTab(target, TEAMS_PAGE);
}

/** Typing or picking in the open tab. @param {HTMLElement} field */
function typed(field) {
  if (openTab() === TEAMS_TAB.members) typedInMembersTab(field, redrawTeams);
  else typedInTeamsTab(field, body);
}

/** @type {import('./page.js').Section} */
const TEAMS = {
  id: SECTION.teams,
  label: 'Teams', icon: TEAM_ICON,
  html: () => `<div class="set-teams">${tabsHtml()}${openTab() === TEAMS_TAB.members ? membersTabHtml() : teamsTabHtml()}</div>`,
  refresh: loadAll,
  opened: loadAll,
  drawn(root) {
    if (openTab() === TEAMS_TAB.members) return drawMembersTab(root, redrawTeams);
    drawTeamsTab(root);
    /** @type {HTMLInputElement | null} */ (root.querySelector(NAME_FIELD))?.select();
  },
  click(e) {
    const target = targetOf(e);
    if (!target.closest(ROOT)) return false;
    const tab = /** @type {HTMLElement | null} */ (target.closest('[data-tm-tab]'));
    const button = /** @type {HTMLElement | null} */ (target.closest('[data-tm-make]'));
    if (tab) void showTab(tab.dataset.tmTab ?? TEAMS_TAB.teams);
    else if (button) void make(button);
    else if (openTab() === TEAMS_TAB.members) clickMembersTab(target, MEMBERS_PAGE);
    else clickTeams(target);
    return true;
  },
  input(e) {
    const field = targetOf(e);
    if (field.matches(NAME_FIELD)) savedGoalsTyped(/** @type {HTMLInputElement} */ (field).value);
    else if (field.closest(ROOT)) typed(field);
  },
  change(e) {
    if (!targetOf(e).closest(ROOT)) return false;
    typed(targetOf(e));
    return true;
  },
};

// The saved goals came or changed: the list is drawn again, unless a name is being typed.
on(EVENTS.savedGoals, () => {
  if (!isRenaming() && body.querySelector(ROOT)) redrawIfShowing(SECTION.teams);
});
// The teams or members changed on the host (saved or deleted here, or by another window): the team and member shown are
// read again as they're saved now, unless they have changes of their own, which stay (and aren't drawn over while one
// is being typed in). Also while another section shows: they're read anew when this one opens.
on(EVENTS.teams, () => {
  if (!hasChanges()) stopEditing();
  if (!memberHasChanges()) rereadMember();
  const root = body.querySelector(ROOT);
  if (!root) return;
  const inside = root.contains(document.activeElement);
  if (openTab() === TEAMS_TAB.members ? mayRedrawMember(inside) : mayRedraw(inside)) redrawIfShowing(SECTION.teams);
});

export default TEAMS;
