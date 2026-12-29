// @ts-check
// Where a saved prompt goes in an agent's terminal: the Chat view's prompt box when the view shows (compact.js says
// how, at its start: it can't be imported from here, it already leads to snippets.js), else the agent's own input line,
// pasted there as one piece so its newlines don't send it line by line.

import { PAGE } from './protocol.js';
import { send } from './host.js';
import { startPromptTasks } from './prompttasks.js';
import { withTasksNote } from './todomention.js';

/**
 * The Chat view's box: whether it shows in a terminal, and how it takes a prompt (true when it took it); `apart` keeps
 * it a word of its own, with spaces where it would touch the words around it. putFiles puts files there, by name.
 * @typedef {{ shows: (tab: Tab) => boolean, put: (tab: Tab, text: string, sendNow: boolean, apart?: boolean) => boolean,
 *   putFiles: (tab: Tab, paths: string[]) => boolean }} PromptBox
 */

/** @type {PromptBox} */
let box = { shows: () => false, put: () => false, putFiles: () => false };

/**
 * compact.js hands in its box.
 * @param {PromptBox} given
 */
export function setPromptBox(given) {
  box = given;
}

/**
 * Whether a prompt for this terminal goes in the Chat view's box (where {{todo}} is picked at the caret).
 * @param {Tab} tab
 */
export const boxShows = tab => box.shows(tab);

/**
 * Puts files in the Chat view's box at the caret, each as its name; false when the view doesn't show.
 * @param {Tab} tab
 * @param {string[]} paths whole
 */
export const putFiles = (tab, paths) => box.putFiles(tab, paths);

/** Bracketed paste: the agent takes a text of several lines as one, so its newlines don't send it line by line. */
export const PASTE_START = '\x1b[200~';
export const PASTE_END = '\x1b[201~';
/** Enter waits this long after a paste: an agent that gets both at once can take the Enter as part of the text. */
const ENTER_AFTER_MS = 200;

/**
 * Puts a prompt in an agent's input: the Chat view's box, or its own line. With `sendNow`, Enter sends it too.
 * @param {Tab} tab
 * @param {string} typed
 * @param {boolean} sendNow
 */
export function putPrompt(tab, typed, sendNow) {
  if (box.put(tab, typed, sendNow)) return;
  // The Chat view's box adds the note on the To do tasks it names as it sends; the agent's own line gets it here.
  const text = withTasksNote(typed);
  send(PAGE.input, { id: tab.id, data: `${PASTE_START}${text}${PASTE_END}` });
  if (sendNow) {
    setTimeout(() => send(PAGE.input, { id: tab.id, data: '\r' }), ENTER_AFTER_MS);
    // Its hook report is cut on a long prompt, and a {{todo}} task's id comes near its end.
    startPromptTasks(tab, text);
  }
  tab.view?.term.focus();
}
