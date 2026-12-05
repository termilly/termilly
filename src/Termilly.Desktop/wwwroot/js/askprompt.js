// @ts-check
// What a permission prompt says, sorted for the preview dialog (js/compactpreview.js): the command whole again (the
// terminal broke its long lines), why the agent runs it, Claude Code's warning and the time left before it blocks the
// request by itself. Claude Code draws a command prompt as its heading ("Bash command"), the description, the command
// between dashed rules, then any warning and the question. Codex starts its command with "$ ". Anything else is shown
// as its lines, tidied. Pure: a menu in, a prompt out.

import { previewNotes, dedent } from './compactcard.js';
import { SHELL } from './asksteps.js';

/**
 * @typedef {{ heading: string, description: string, command: string | null, language: string | null,
 *   warning: string, blockIn: number | null, lines: string[], notes: string[] }} AskPrompt
 *   heading: the prompt's first line ("Bash command"); command: what it runs, its lines joined again, or null when
 *   the prompt isn't a command's; language: the command's, for its colours; warning: Claude Code's own warning, empty
 *   when it has none; blockIn: seconds left before Claude Code blocks the request by itself; lines: the prompt as
 *   drawn without rules, countdown and question, for a prompt that isn't a command; notes: what the prompt lacks
 */

/** A dashed rule Claude Code draws around a command. */
const DASHES = /^[╌┄┈-]{8,}$/;
/** A full rule across the screen. */
const RULE = /^[─━]{8,}$/;
/** Claude Code's command headings, and the language each command is in. */
const HEADINGS = Object.freeze({ 'Bash command': SHELL.bash, 'PowerShell command': SHELL.powershell });
/** Codex starts the command it asks to run with this. */
const CODEX_COMMAND = /^\$ /;
/** The bash colours for a Codex command. */
const BASH = SHELL.bash;
/** Claude Code's countdown, from where it starts to the end of the text after the command. */
const COUNTDOWN = /(?:⚠\s*)?Claude Code will automatically block this request in (\d+):(\d{2})\b.*$/s;
const SECONDS_PER_MINUTE = 60;
/** The box sides and margin around a command take this many of the rule's columns. */
const BOX_INSET = 2;

/**
 * The prompt a menu asks, sorted.
 * @param {import('./compactcard.js').Menu} menu
 * @returns {AskPrompt}
 */
export function readAsk(menu) {
  const notes = previewNotes(menu);
  // A question with no prompt drawn (Claude Code's own questions) has only what it's about.
  const lines = menu.prompt?.length ? withoutQuestion(menu.prompt, menu.title) : menu.context;
  return claudeCommand(lines, notes) ?? codexCommand(lines, notes) ?? other(lines, notes);
}

/**
 * Claude Code's command prompt: heading, description, the command between dashed rules, and after it the warning
 * and the countdown; null when the lines aren't drawn that way.
 * @param {string[]} lines
 * @param {string[]} notes
 * @returns {AskPrompt | null}
 */
function claudeCommand(lines, notes) {
  const top = lines.findIndex(line => line.trim());
  const heading = lines[top]?.trim() ?? '';
  const language = Object.hasOwn(HEADINGS, heading) ? HEADINGS[/** @type {keyof typeof HEADINGS} */ (heading)] : null;
  const open = lines.findIndex(line => DASHES.test(line.trim()));
  const close = open < 0 ? -1 : lines.findIndex((line, i) => i > open && DASHES.test(line.trim()));
  if (!language || close < 0) return null;
  const width = lines[open].trim().length - BOX_INSET;
  const { warning, blockIn } = countdown(paragraph(lines.slice(close + 1)));
  return {
    heading, language, warning, blockIn, notes, lines: [],
    description: paragraph(lines.slice(top + 1, open)),
    command: unwrap(dedent(lines.slice(open + 1, close)), width).join('\n'),
  };
}

/**
 * Codex's command prompt: its title, the command from the "$ " line to the next blank one, and its reason after.
 * @param {string[]} lines
 * @param {string[]} notes
 * @returns {AskPrompt | null}
 */
function codexCommand(lines, notes) {
  const start = lines.findIndex(line => CODEX_COMMAND.test(line.trim()));
  if (start < 0) return null;
  const blank = lines.findIndex((line, i) => i > start && !line.trim());
  const end = blank < 0 ? lines.length : blank;
  const command = dedent(lines.slice(start, end));
  command[0] = command[0].replace(CODEX_COMMAND, '');
  return {
    heading: paragraph(lines.slice(0, start)), description: paragraph(lines.slice(end)), command: command.join('\n'),
    language: BASH, warning: '', blockIn: null, lines: [], notes,
  };
}

/**
 * Any other prompt: its lines without rules, with the countdown taken out.
 * @param {string[]} lines
 * @param {string[]} notes
 * @returns {AskPrompt}
 */
function other(lines, notes) {
  const kept = lines.filter(line => !DASHES.test(line.trim()) && !RULE.test(line.trim()));
  const at = kept.findIndex(line => COUNTDOWN.test(line));
  const { blockIn } = countdown(at < 0 ? '' : kept.slice(at).join(' '));
  const shown = at < 0 ? kept : kept.slice(0, at);
  return { heading: '', description: '', command: null, language: null, warning: '', blockIn, lines: dedent(shown), notes };
}

/**
 * The prompt's lines without its question at the end (the dialog asks it with the choices).
 * @param {string[]} lines
 * @param {string} question
 */
function withoutQuestion(lines, question) {
  const end = lines.findLastIndex(line => line.trim());
  return end >= 0 && question && lines[end].trim() === question.trim() ? lines.slice(0, end) : lines;
}

/**
 * Claude Code's warning and its countdown, apart.
 * @param {string} text
 * @returns {{ warning: string, blockIn: number | null }}
 */
function countdown(text) {
  const found = COUNTDOWN.exec(text);
  if (!found) return { warning: text, blockIn: null };
  return { warning: text.slice(0, found.index).trim(), blockIn: Number(found[1]) * SECONDS_PER_MINUTE + Number(found[2]) };
}

/**
 * Lines of words as one paragraph.
 * @param {string[]} lines
 */
const paragraph = lines => lines.map(line => line.trim()).filter(Boolean).join(' ');

/**
 * The command's lines as it was written: a line the terminal broke goes back on the one before. A line was broken
 * there when its next word wouldn't have fitted after it; a line of its own starts indented or would have fitted.
 * A row with no space in it was a word too long for a row, cut, so its rest joins without a space.
 * @param {string[]} lines
 * @param {number} width the columns the command had
 */
export function unwrap(lines, width) {
  /** @type {string[]} */
  const out = [];
  // The last row drawn: what the next line's first word didn't fit after.
  let row = '';
  for (const line of lines) {
    const word = line.split(' ')[0].length;
    const broken = out.length > 0 && line !== '' && !/^\s/.test(line) && row !== '' && row.length + 1 + word > width;
    if (broken) out[out.length - 1] += (row.length >= width - 1 && !row.includes(' ') ? '' : ' ') + line;
    else out.push(line);
    row = line;
  }
  return out;
}
