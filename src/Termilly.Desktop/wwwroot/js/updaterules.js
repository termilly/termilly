// @ts-check
// What Termilly says of a check for an update: in Settings › About, and in the note after a check the user asked for
// from the logo's menu (js/update.js). No page here, so the words are tested as they are.

/** Nothing newer, said after a check the user asked for. */
export const UP_TO_DATE = 'You are up to date!';
export const CHECK_FAILED = 'Couldn’t reach the update server; it tries again later.';

/** @param {string} version the newer version */
export const availableText = version => `Termilly ${version} is available.`;

/**
 * What a finished check the user asked for says.
 * @param {{ failed?: boolean, available: { version: string } | null }} status the host's word after the check
 */
export function checkAnswer(status) {
  if (status.failed) return CHECK_FAILED;
  return status.available ? availableText(status.available.version) : UP_TO_DATE;
}
