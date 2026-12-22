// @ts-check
// Settings › Teams › Team members (js/settings/teams.js shows it): the saved members, the one picked to change
// (js/memberform.js), its menu, and New member, which can make a specialist.

import { ICONS } from './ui.js';
import { showMenu, dropdown } from './popups.js';
import {
  shownMember, isNewMember, editMember, newMember, inputMember, clickMember, deleteShownMember, teamsOfShown, focusRefused,
  MEMBER_KIND, MEMBER_PICK,
} from './memberform.js';
import { mayLeave, MEMBER_DRAFT } from './teamswitch.js';
import { membersViewHtml } from './memberformview.js';
import { learnEfforts, effortMeterHtml } from './teameffort.js';
import { agentBadge } from './teamviews.js';

/** @typedef {{ redraw: () => void, showTeam: (id: string) => void }} TabActions what the tab asks of the page: to be drawn again, to show a team */

/** The tab's markup. */
export const membersTabHtml = () => membersViewHtml(shownMember(), { isNew: isNewMember(), using: teamsOfShown() });

/**
 * Once the tab is in the page: its pickers as the app's own, the agent's efforts asked for, and the field a refused
 * save named focused.
 * @param {ParentNode} root
 * @param {() => void} redraw
 */
export function drawMembersTab(root, redraw) {
  const m = shownMember();
  if (m) learnEfforts(m.agent, redraw);
  for (const s of /** @type {NodeListOf<HTMLSelectElement>} */ (root.querySelectorAll('.mf-form select'))) {
    const look = s.classList.contains(MEMBER_PICK.agent) ? (/** @type {HTMLOptionElement} */ o) => ({ icon: agentBadge(o.value) })
      : s.classList.contains(MEMBER_PICK.effort) && m ? (/** @type {HTMLOptionElement} */ o) => ({ icon: effortMeterHtml({ ...m, effort: o.value }) }) : undefined;
    dropdown(s, look);
  }
  focusRefused(root);
}

/** New member: one of our roles, or a specialist. @param {HTMLElement} button @param {() => void} redraw */
export const openNewMenu = (button, redraw) => showMenu([
  { label: 'Member', icon: ICONS.plus, action: () => showNew(MEMBER_KIND.member, redraw) },
  { label: 'Specialist', icon: ICONS.star, action: () => showNew(MEMBER_KIND.specialist, redraw) },
], button);

/** @param {string} kind @param {() => void} redraw */
async function showNew(kind, redraw) {
  if (!await mayLeave(MEMBER_DRAFT)) return;
  newMember(kind);
  redraw();
}

/** Another member, once you've said what to do with your changes. @param {string} id @param {() => void} redraw */
async function showMember(id, redraw) {
  if (!await mayLeave(MEMBER_DRAFT)) return;
  editMember(id);
  redraw();
}

/** @param {HTMLElement} button @param {() => void} redraw */
const openMemberMenu = (button, redraw) => showMenu([
  { label: 'Delete', icon: ICONS.trash, danger: true, action: () => { deleteShownMember().then(deleted => { if (deleted) redraw(); }); } },
], button);

/**
 * A click in the tab.
 * @param {HTMLElement} target
 * @param {TabActions} page
 */
export function clickMembersTab(target, page) {
  const at = (/** @type {string} */ selector) => /** @type {HTMLElement | null} */ (target.closest(selector));
  const pick = at('[data-mf-pick]');
  const team = at('[data-mf-team]');
  const more = at('[data-mf-more]');
  if (pick) {
    if (pick.dataset.mfPick !== shownMember()?.id) void showMember(pick.dataset.mfPick ?? '', page.redraw);
  } else if (team) page.showTeam(team.dataset.mfTeam ?? '');
  else if (more) openMemberMenu(more, page.redraw);
  else clickMember(target).then(changed => { if (changed) page.redraw(); });
}

/** Typing or picking in the form; a picker that changes what else is offered draws it again. @param {HTMLElement} field @param {() => void} redraw */
export function typedInMembersTab(field, redraw) {
  if (inputMember(field, field.closest('.mf-form'))) redraw();
}
