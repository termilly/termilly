// @ts-check
// Where a saved prompt goes in an agent's terminal: the Termilly view's prompt box when the view shows (compact.js says
// how, at its start: it can't be imported from here, it already leads to snippets.js), else the agent's own input line,
// pasted there as one piece so its newlines don't send it line by line.

import { PAGE } from './protocol.js';
import { send } from './host.js';

/**
 * The Termilly view's box: whether it shows in a terminal, and how it takes a prompt (true when it took it).
 * @typedef {{ shows: (tab: Tab) => boolean, put: (tab: Tab, text: string, sendNow: boolean) => boolean }} PromptBox
 */

/** @type {PromptBox} */
let box = { shows: () => false, put: () => false };

/**
 * compact.js hands in its box.
 * @param {PromptBox} given
 */
export function setPromptBox(given) {
  box = given;
}

/**
 * Whether a prompt for this terminal goes in the Termilly view's box (where {{todo}} is picked at the caret).
 * @param {Tab} tab
 */
export const boxShows = tab => box.shows(tab);

/** Bracketed paste: the agent takes a text of several lines as one, so its newlines don't send it line by line. */
export const PASTE_START = '\x1b[200~';
export const PASTE_END = '\x1b[201~';
/** Enter waits this long after a paste: an agent that gets both at once can take the Enter as part of the text. */
const ENTER_AFTER_MS = 200;

/**
 * Puts a prompt in an agent's input: the Termilly view's box, or its own line. With `sendNow`, Enter sends it too.
 * @param {Tab} tab
 * @param {string} text
 * @param {boolean} sendNow
 */
export function putPrompt(tab, text, sendNow) {
  if (box.put(tab, text, sendNow)) return;
  send(PAGE.input, { id: tab.id, data: `${PASTE_START}${text}${PASTE_END}` });
  if (sendNow) setTimeout(() => send(PAGE.input, { id: tab.id, data: '\r' }), ENTER_AFTER_MS);
  tab.view?.term.focus();
}
