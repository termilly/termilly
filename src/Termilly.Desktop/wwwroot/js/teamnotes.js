// @ts-check
// What the note at the bottom of the window says once a team in Settings › Teams is added, saved or deleted
// (js/teamform.js shows it), so the change is confirmed where you made it: only once the host has written it, and
// why not when it couldn't.

/** What happened to a team, in the words the note uses. */
export const TEAM_CHANGE = Object.freeze({ added: 'added', saved: 'saved', deleted: 'deleted' });

/** What a change was trying to do, for the note when it couldn't. @type {Readonly<Record<string, string>>} */
const TRIED = Object.freeze({ [TEAM_CHANGE.added]: 'add', [TEAM_CHANGE.saved]: 'save', [TEAM_CHANGE.deleted]: 'delete' });

/** What a note calls a team. */
const TEAM_WORD = 'Team';

/** "Team Reviewers", or "Team" for one with no name. @param {string} name */
const teamWords = name => (name.trim() ? `${TEAM_WORD} ${name.trim()}` : TEAM_WORD);

/**
 * The note for a team that was added, saved or deleted: "Team Reviewers saved", or "Team saved" when it has no name.
 * @param {string} change one of TEAM_CHANGE
 * @param {string} name the team's name
 */
export const teamChangeText = (change, name) => `${teamWords(name)} ${change}`;

/**
 * The note for a change that wasn't written: "Couldn't save Team Reviewers: the disk is full".
 * @param {string} change one of TEAM_CHANGE
 * @param {string} name the team's name
 * @param {string} why the host's reason
 */
export const teamFailedText = (change, name, why) => `Couldn't ${TRIED[change] ?? TRIED[TEAM_CHANGE.saved]} ${teamWords(name)}: ${why}`;

/**
 * Waits for the host's answer to a team's write, then shows what came of it: the change, or why it wasn't made.
 * @param {Promise<unknown>} written saveTeam's or deleteTeam's answer
 * @param {string} change one of TEAM_CHANGE
 * @param {string} name the team's name
 * @param {{ done: (text: string) => void, failed: (text: string) => void }} show
 * @returns {Promise<boolean>} whether it was written
 */
export async function noteTeamChange(written, change, name, show) {
  try {
    await written;
  } catch (e) {
    if (!(e instanceof Error)) throw e;
    show.failed(teamFailedText(change, name, e.message));
    return false;
  }
  show.done(teamChangeText(change, name));
  return true;
}
