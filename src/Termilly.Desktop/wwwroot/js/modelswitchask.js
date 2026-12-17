// @ts-check
// Claude Code's "Switch model?": since 2.1.339 a /model typed in a conversation asks before it switches, as the
// history is read again by the new model. The status bar's picker (js/modelpicker.js) already has the user's pick, so
// it answers Yes itself while the Chat keeps the terminal out of sight. Pure, so the tests can load it on its own.

/** What the question is called, and how its Yes starts ("Yes, switch to Opus 5.5"). */
const QUESTION = 'Switch model?';
const YES = /^Yes, switch to\b/;

/**
 * The key that says Yes to Claude Code's question before it switches the model; null for any other list.
 * @param {import('./compactcard.js').Menu | null | undefined} menu the list its screen shows
 */
export function switchConfirmKey(menu) {
  if (!menu) return null;
  const says = [menu.title, ...(menu.prompt ?? []), ...menu.context];
  const yes = menu.choices.find(choice => YES.test(choice.label));
  return yes && says.some(row => row.trim() === QUESTION) ? yes.key : null;
}
