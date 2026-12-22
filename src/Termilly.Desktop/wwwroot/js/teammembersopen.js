// @ts-check
// Opening Settings › Teams from elsewhere: on Team members with a member chosen (the Implement window), or on Teams
// with New team's dialog (the + menu and the palette). Changes not saved on either tab are asked about first.

import { emit, EVENTS } from './store.js';
import { SECTION, redrawIfShowing } from './settings/page.js';
import { mayLeave, TEAM_DRAFT, MEMBER_DRAFT } from './teamswitch.js';
import { stopEditing } from './teamform.js';
import { editMember, newMember, MEMBER_KIND } from './memberform.js';
import { setTab, TEAMS_TAB } from './teamtabs.js';
import { askNewTeam } from './teamstab.js';

/** Whether both tabs may drop what they show: none has changes, or you've said what to do with them. */
const mayLeaveBoth = async () => await mayLeave(TEAM_DRAFT) && await mayLeave(MEMBER_DRAFT);

/**
 * Opens Settings › Teams on Team members with this member chosen; no id or an unknown one chooses the first, and
 * `new` shows an empty member form instead. Resolves with whether it opened (false: you stayed with your changes).
 * @param {string | null} [id]
 * @param {{ new?: boolean }} [options]
 * @returns {Promise<boolean>}
 */
export async function openMember(id = null, { new: isNew = false } = {}) {
  if (!await mayLeaveBoth()) return false;
  stopEditing();
  if (isNew) newMember(MEMBER_KIND.member);
  else editMember(id);
  setTab(TEAMS_TAB.members);
  emit(EVENTS.openSettings, SECTION.teams);
  return true;
}

/** Opens Settings › Teams on Teams, with New team's dialog over it. */
export async function openNewTeam() {
  if (!await mayLeaveBoth()) return;
  stopEditing();
  editMember(null);
  setTab(TEAMS_TAB.teams);
  emit(EVENTS.openSettings, SECTION.teams);
  await askNewTeam(() => redrawIfShowing(SECTION.teams));
}
