// @ts-check
// What the note at the bottom of the window says once a team in Settings › Teams is added, saved or deleted
// (js/teamform.js shows it), so the change is confirmed where you made it.

/** What happened to a team, in the words the note uses. */
export const TEAM_CHANGE = Object.freeze({ added: 'added', saved: 'saved', deleted: 'deleted' });

/**
 * The note for a team that was added, saved or deleted: "Team Reviewers saved", or "Team saved" when it has no name.
 * @param {string} change one of TEAM_CHANGE
 * @param {string} name the team's name
 */
export function teamChangeText(change, name) {
  const shown = name.trim();
  return `${shown ? `Team ${shown}` : 'Team'} ${change}`;
}
