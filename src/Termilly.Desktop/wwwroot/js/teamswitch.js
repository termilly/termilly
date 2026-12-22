// @ts-check
// Another team or team member to show in Settings › Teams, or the other tab: changes to the one shown that aren't saved
// are asked about first, as only one team (js/teamform.js) and one member (js/memberform.js) are kept at a time.

import { saveDialog, SAVE_ANSWER } from './dialogs.js';
import { editTeam, losesChanges, editedName, saveShown, saveUnderWay } from './teamform.js';
import { losesMemberChanges, editedMemberName, saveShownMember, memberSaveUnderWay } from './memberform.js';

/**
 * What's being edited, as the question needs it.
 * @typedef {{ underWay: () => Promise<boolean> | null, loses: () => boolean, name: () => string, save: () => Promise<boolean> }} Draft
 */

/** The team shown. @type {Draft} */
export const TEAM_DRAFT = Object.freeze({ underWay: saveUnderWay, loses: losesChanges, name: editedName, save: saveShown });
/** The member shown. @type {Draft} */
export const MEMBER_DRAFT = Object.freeze({ underWay: memberSaveUnderWay, loses: losesMemberChanges, name: editedMemberName, save: saveShownMember });

/**
 * Whether what's shown may go: at once, or once you've said what to do with your changes. False: you stay, with them.
 * Don't save leaves them in the draft, for the caller to drop by showing something else.
 * @param {Draft} draft
 * @param {typeof saveDialog} [ask]
 */
export async function mayLeave(draft, ask = saveDialog) {
  // Save was just clicked: its answer says whether there's anything left to ask about.
  const underWay = draft.underWay();
  if (underWay && !await underWay) return false;
  if (!draft.loses()) return true;
  const answer = await ask({ title: `Save your changes to ${draft.name()}?`, body: 'They’re lost if you don’t save them.' });
  if (answer === null) return false;
  // Waited for: a save that fails, or something typed meanwhile, leaves you where you were, with your changes.
  return answer === SAVE_ANSWER.discard || (await draft.save() && !draft.loses());
}

/**
 * Shows another team, once you've said what to do with your changes.
 * @param {string} id
 * @param {() => void} shown runs once it's the team being edited; not when you stay
 * @param {typeof saveDialog} [ask]
 */
export async function switchTeam(id, shown, ask = saveDialog) {
  if (!await mayLeave(TEAM_DRAFT, ask)) return;
  editTeam(id);
  shown();
}
