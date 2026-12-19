// @ts-check
// Which of the Notepad's format row buttons (js/notepadformat.js) show pressed: the formats the selection is in, read
// from the page's Markdown. Pressed, a button takes its format off (js/markdownedit.js).

import { MD_COMMAND, hasMark, linkAround, allListed, allQuoted } from './markdownedit.js';
import { inCode } from './markdowncode.js';
import { inCodeBlock, fencedAt } from './markdownblocks.js';
import { linesOf, LIST_KIND } from './markdownlines.js';

/** @typedef {import('./markdownedit.js').MdCommand} MdCommand */

/** The marks within a line that show pressed. */
const MARKS = Object.freeze(/** @type {const} */ ([MD_COMMAND.bold, MD_COMMAND.italic, MD_COMMAND.strike]));
/** Each list's button, by its kind. */
const LIST_BUTTONS = Object.freeze({ [LIST_KIND.bullets]: MD_COMMAND.bullets, [LIST_KIND.numbered]: MD_COMMAND.numbered, [LIST_KIND.tasks]: MD_COMMAND.tasks });

/**
 * The formats the selection is in. In a code block only Code block, and on its fences none: its text is code, not
 * Markdown.
 * @param {string} text @param {number} start @param {number} end
 * @returns {Set<MdCommand>}
 */
export function activeCommands(text, start, end) {
  /** @type {Set<MdCommand>} */
  const on = new Set();
  if (fencedAt(text, start, end)) return on.add(MD_COMMAND.codeBlock);
  if (inCodeBlock(text, start) || inCodeBlock(text, end)) return on;
  for (const mark of MARKS) if (hasMark(text, start, end, mark)) on.add(mark);
  if (inCode(text, start, end)) on.add(MD_COMMAND.code);
  if (linkAround(text, start, end)) on.add(MD_COMMAND.link);
  const { lines } = linesOf(text, start, end);
  for (const [kind, command] of Object.entries(LIST_BUTTONS)) if (allListed(lines, kind)) on.add(command);
  if (allQuoted(lines)) on.add(MD_COMMAND.quote);
  return on;
}
