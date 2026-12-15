// @ts-check
// What Gift a star says came of it (js/giftstar.js). No page here, so it's tested as it is.

/**
 * Whether Termilly has the user's star now, whether it had it before, and the GitHub account it's from.
 * @typedef {{ starred: boolean, already?: boolean, login?: string | null }} StarGiven
 */

/** @param {StarGiven} given */
export function starText({ starred, already, login }) {
  if (!starred) return 'You can star Termilly on its GitHub page, now open in your browser.';
  const from = login ? ` as ${login}` : '';
  return already ? `You already starred Termilly${from}. Thank you!` : `You starred Termilly${from}. Thank you!`;
}
