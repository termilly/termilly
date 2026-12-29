// @ts-check
// Files and folders dropped on a terminal while its Chat view shows (js/terminals.js) go into the view's prompt box, at
// the caret, for the user to send with words around them; nothing is typed at the agent. The box shows their names and
// sends their whole paths (js/boxfileview.js).

import { putFiles } from './agentbox.js';

const SPACE = /\s/;

/** The folder the agent works in, which the box's @ files start from. @param {Tab} tab */
export const agentFolder = tab => tab.agent?.folder ?? tab.cwd ?? tab.lastCwd ?? null;

/**
 * Names to put in place of text[start, end): a space on either side where a word would touch them.
 * @param {string} value the box's text
 * @param {number} start
 * @param {number} end
 * @param {string} names
 */
export function spacedNames(value, start, end, names) {
  const before = start > 0 && !SPACE.test(value[start - 1]) ? ' ' : '';
  const after = SPACE.test(value[end] ?? '') ? '' : ' ';
  return before + names + after;
}

/**
 * Puts dropped files in the Chat view's box; false when the view doesn't show, so the terminal types them,
 * and on a paired computer's terminal, whose agent can't read this one's files.
 * @param {Tab} tab
 * @param {string[]} paths
 */
export const dropInChat = (tab, paths) => !tab.virtual && putFiles(tab, paths);
