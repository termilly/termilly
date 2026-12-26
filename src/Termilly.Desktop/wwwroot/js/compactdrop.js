// @ts-check
// Files and folders dropped on a terminal while its Chat view shows (js/terminals.js) go into the view's prompt box as
// their names, at the caret, for the user to send with words around them; nothing is typed at the agent. In the agent's
// folder a name is the path from there (src\app.js), which is how the agent reads it; anything else goes in whole.

import { sepOf } from './filepaths.js';
import { putNames } from './agentbox.js';

/** A name with spaces is quoted, so it reads as one. */
const NEEDS_QUOTES = /\s/;
const SPACE = /\s/;
/** The separator of a Windows path (filepaths.js sepOf). */
const WINDOWS_SEP = '\\';

/** The folder the agent works in, which the box's @ files and dropped files' names start from. @param {Tab} tab */
export const agentFolder = tab => tab.agent?.folder ?? tab.cwd ?? tab.lastCwd ?? null;

/**
 * @param {string} path
 * @param {string | null} folder the agent's
 */
function nameOf(path, folder) {
  const start = folder ? startOf(folder) : '';
  // Windows paths are the same in any case; Linux and macOS ones aren't.
  const inside = !!start && (sepOf(folder ?? '') === WINDOWS_SEP ? path.toLowerCase().startsWith(start.toLowerCase()) : path.startsWith(start));
  const name = inside && path.length > start.length ? path.slice(start.length) : path;
  return NEEDS_QUOTES.test(name) ? `"${name}"` : name;
}

/** What the paths inside a folder start with: the folder and its separator once (C:\ and / have it already). @param {string} folder */
const startOf = folder => (folder.endsWith(sepOf(folder)) ? folder : folder + sepOf(folder));

/**
 * What goes in the box for dropped files and folders: their names, one after another.
 * @param {string[]} paths
 * @param {string | null} folder the agent's
 */
export const droppedText = (paths, folder) => paths.map(p => nameOf(p, folder)).join(' ');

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
 * Puts dropped files' names in the Chat view's box; false when the view doesn't show, so the terminal types them,
 * and on a paired computer's terminal, whose agent can't read this one's files.
 * @param {Tab} tab
 * @param {string[]} paths
 */
export const dropInChat = (tab, paths) => !tab.virtual && putNames(tab, droppedText(paths, agentFolder(tab)));
