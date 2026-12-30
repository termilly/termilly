// @ts-check
// What a permission prompt says, sorted for the preview dialog (js/compactpreview.js): Claude Code's command as it
// drew it, why the agent runs it, its warning and the time left before it blocks the request by itself. It draws a
// command prompt as its heading ("Bash command"), the description, the command between dashed rules, then any warning
// and the question. The terminal may have broken a long line of the command, which can't be told apart from a line of
// its own, and drops spaces at a line's end, so the screen's copy is never taken for the command: the command itself
// comes from Claude Code's hook (PermissionRequest) and is used when it is what the screen shows. Without it the
// command shows as drawn, the lines that may be broken marked, and isn't read out as steps.
// Codex's prompts and anything else show as their lines, tidied. Pure: a menu in, a prompt out.

import { previewNotes, dedent } from './compactcard.js';
import { BLOCK_COUNTDOWN } from './askcountdown.js';
import { SHELL } from './asksteps.js';

/**
 * @typedef {{ heading: string, description: string, command: string | null, language: string | null, exact: boolean,
 *   broken: number[], warning: string, blockIn: number | null, lines: string[], notes: string[] }} AskPrompt
 *   heading: the prompt's first line ("Bash command"); command: what it runs, its lines as drawn, or null when the
 *   prompt isn't a Claude Code command's; language: the command's, for its colours; exact: it is the command exactly, as
 *   the hook passed it (only then is it read out as steps); broken: the lines that
 *   may go on the one before (the terminal ran out of room there), which can't be told from a line of their own;
 *   warning: Claude Code's own warning, empty when it has none; blockIn: seconds left before Claude Code blocks the
 *   request by itself; lines: the prompt as drawn without rules, countdown and question, for a prompt that isn't a
 *   command; notes: what the prompt lacks
 */

/** A dashed rule Claude Code draws around a command. */
const DASHES = /^[╌┄┈]{8,}$/;
/** A full rule across the screen. */
const RULE = /^[─━]{8,}$/;
/** Claude Code's command headings, and the language each command is in. */
const HEADINGS = Object.freeze({ 'Bash command': SHELL.bash, 'PowerShell command': SHELL.powershell });
/** Claude Code's countdown, from where it starts to the end of the text after the command. */
const COUNTDOWN = new RegExp(`(?:\\u26a0\\s*)?${BLOCK_COUNTDOWN}(\\d+):(\\d{2})\\b.*$`, 's');
const SECONDS_PER_MINUTE = 60;
/** Any run of white space: the screen breaks lines, indents and drops spaces at a line's end. */
const SPACES = /\s+/g;
/** The box sides and margin around a command take this many of the rule's columns. */
const BOX_INSET = 2;

/**
 * The prompt a menu asks, sorted. A prompt whose start or lines are missing shows as it is.
 * @param {import('./compactcard.js').Menu} menu
 * @param {string | null} [asked] the command the agent's hook says it asks to run, exactly
 * @returns {AskPrompt}
 */
export function readAsk(menu, asked = null) {
  const notes = previewNotes(menu);
  // A question with no prompt drawn (Claude Code's own questions) has only what it's about. The question itself is
  // asked over the choices, so with none it stays in the text.
  const drawn = menu.prompt?.length ? menu.prompt : menu.context;
  const lines = menu.choices.length ? withoutQuestion(drawn, menu.title) : drawn;
  // Only a prompt read off the screen: the text a question is about (a plan's file) may look like one.
  const command = notes.length || !menu.prompt?.length ? null : claudeCommand(lines, notes);
  return command ? exactly(command, asked) : other(lines, notes);
}

/**
 * The prompt with the command the hook passed in place of the screen's copy, when that is what the screen shows.
 * @param {AskPrompt} ask
 * @param {string | null} asked
 * @returns {AskPrompt}
 */
function exactly(ask, asked) {
  const same = asked !== null && ask.command !== null && asked.replace(SPACES, '') === ask.command.replace(SPACES, '');
  return same ? { ...ask, command: asked, exact: true, broken: [] } : ask;
}

/**
 * Claude Code's command prompt: heading, description, the command between its first and last dashed rules, and after
 * them the warning and the countdown; null when the lines aren't drawn that way.
 * @param {string[]} lines
 * @param {string[]} notes
 * @returns {AskPrompt | null}
 */
function claudeCommand(lines, notes) {
  const top = lines.findIndex(line => line.trim());
  const heading = lines[top]?.trim() ?? '';
  const language = Object.hasOwn(HEADINGS, heading) ? HEADINGS[/** @type {keyof typeof HEADINGS} */ (heading)] : null;
  const open = lines.findIndex(line => DASHES.test(line.trim()));
  const close = lines.findLastIndex(line => DASHES.test(line.trim()));
  if (!language || open < 0 || close <= open) return null;
  const command = dedent(lines.slice(open + 1, close));
  const broken = mayBeBroken(command, lines[open].trim().length - BOX_INSET);
  const { warning, blockIn } = countdown(paragraph(lines.slice(close + 1)));
  return {
    heading, language, warning, blockIn, notes, lines: [], command: command.join('\n'), exact: false, broken,
    description: paragraph(lines.slice(top + 1, open)),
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
  return { heading: '', description: '', command: null, language: null, exact: false, broken: [], warning: '', blockIn, lines: dedent(shown), notes };
}

/**
 * The lines the terminal may have broken off the one before: the first word of each didn't fit after that line. A
 * line of its own looks the same then, so which it is can't be told; a line starting with a space is always its own.
 * @param {string[]} lines
 * @param {number} width the columns the command had
 */
export function mayBeBroken(lines, width) {
  return lines.flatMap((line, i) => (i > 0 && line !== '' && !/^\s/.test(line) && lines[i - 1] !== ''
    && lines[i - 1].length + 1 + line.split(' ')[0].length > width ? [i] : []));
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
