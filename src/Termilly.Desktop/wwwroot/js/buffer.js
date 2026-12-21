// @ts-check
// Reading a terminal's buffer (xterm.js's) as the lines a program printed, rather than the rows the screen shows.

import { platform, PLATFORM } from './host.js';

/** What waits on a password, a host key question or a passphrase rather than a command. */
const NOT_A_PROMPT = /pass(word|phrase)|yes\/no|verification code|otp|login:|\(y\/n\)/i;

/** What a prompt ends in: a shell's own $, #, % or >, or the arrow of a theme such as starship (❯ › ➜ λ »). */
const PROMPT_END = '$#%>❯›➜λ»';
const ENDS_A_PROMPT = new RegExp(`[${PROMPT_END}]$`);
const PROMPT_THEN_COMMAND = new RegExp(`[${PROMPT_END}] \\S`);

/**
 * Whether the cursor sits after what looks like a shell's prompt (a line ending in PROMPT_END), not a password,
 * host key or passphrase question, nor a full-screen program. For shells that don't mark their prompt.
 * @param {any} term xterm
 */
export function atPrompt(term) {
  const buffer = term.buffer.active;
  if (buffer.type === 'alternate') return false;
  const line = (buffer.getLine(buffer.baseY + buffer.cursorY)?.translateToString(true) ?? '').trimEnd();
  return ENDS_A_PROMPT.test(line) &&!NOT_A_PROMPT.test(line);
}

/**
 * Whether the cursor is on a shell's prompt line, with or without a command typed after it ('me@host:~$ ls'): not a
 * question (a password, a username, a host key) nor a full-screen program.
 * @param {any} term xterm
 */
export function onPromptLine(term) {
  if (atPrompt(term)) return true;
  const buffer = term.buffer.active;
  if (buffer.type === 'alternate') return false;
  const line = buffer.getLine(buffer.baseY + buffer.cursorY)?.translateToString(true) ?? '';
  return PROMPT_THEN_COMMAND.test(line) &&!NOT_A_PROMPT.test(line);
}

/**
 * The line that starts on buffer row `y`, with the rows it wrapped onto (up to row `end`) joined on, trimmed. Null
 * when row `y` isn't there or goes on a line that started above it.
 * @param {any} buffer xterm's buffer
 * @param {number} y
 * @param {number} end
 * @returns {string | null}
 */
export function lineFrom(buffer, y, end) {
  const line = buffer.getLine(y);
  if (!line || line.isWrapped) return null;
  let text = line.translateToString(true);
  for (let next = y + 1; next < end && buffer.getLine(next)?.isWrapped; next++) text += buffer.getLine(next).translateToString(true);
  return text;
}

/**
 * Whether buffer row y's line goes on in row y + 1. The terminal marks the rows it wrapped. On Windows, ConPTY
 * ends some programs' long lines (Git Bash's, for one) with a real line break at the edge instead, so there a row
 * filled to the last column with more text after it counts as wrapped too. A line exactly as wide as the terminal
 * (a ruler) would be joined to the next; that's rare in command output.
 * @param {any} buffer xterm's buffer
 * @param {number} y
 * @param {number} cols
 */
export function continuesOnNextRow(buffer, y, cols) {
  const next = buffer.getLine(y + 1);
  if (!next) return false;
  if (next.isWrapped) return true;
  if (platform !== PLATFORM.windows) return false;
  const last = buffer.getLine(y)?.getCell(cols - 1);
  const filled = !!last && (last.getWidth() === 0 || last.getChars().trim() !== '');
  return filled && next.translateToString(true).trim() !== '';
}

/**
 * The row an agent's input starts on, as text: the cursor's row, or for a prompt longer than a row the first of those
 * it runs on over, wrapped by the terminal or by the agent with an indent. The row with the agent's mark, or a blank
 * row above, ends it: what's above is earlier.
 * @param {any} buffer xterm's active buffer
 * @param {string} mark what the agent's input line starts with ('›')
 */
export function inputRowStart(buffer, mark) {
  let y = buffer.baseY + buffer.cursorY;
  let text = buffer.getLine(y)?.translateToString(true) ?? '';
  while (y > 0 && !text.trimStart().startsWith(mark)) {
    const runsOn = buffer.getLine(y)?.isWrapped || /^\s+\S/.test(text);
    const above = runsOn ? buffer.getLine(y - 1)?.translateToString(true) ?? '' : '';
    if (!above.trim()) break;
    y--;
    text = above;
  }
  return text;
}

/**
 * Whether an agent's input line is up: the row its input starts on (inputRowStart) starts with its mark. An agent
 * with no mark always counts as showing it.
 * @param {any} buffer xterm's active buffer, or none (its terminal not open)
 * @param {string | null} mark
 */
export const showsInputMark = (buffer, mark) => !mark || (buffer ? inputRowStart(buffer, mark) : '').trimStart().startsWith(mark);

/** How far up from the screen's bottom an agent's prompt box can start: its prompt on a few rows, the rows under it. */
const PROMPT_BOX_ROWS = 12;
/** A row that's only a box's line. */
const RULE_ROW = /^\s*─{3,}\s*$/;

/**
 * Whether an agent that draws its input in a box (Claude Code) shows it: near the screen's bottom, a row starting with
 * one of its marks right under a rule. A mark in the conversation further up isn't it.
 * @param {any} buffer xterm's active buffer, or none (its terminal not open)
 * @param {string | null} marks each character one of them
 */
export function showsPromptBox(buffer, marks) {
  if (!buffer || !marks) return false;
  const end = buffer.length - 1;
  // The screen only: a box in the scrollback above it is an old one.
  for (let y = end; y > Math.max(buffer.baseY, end - PROMPT_BOX_ROWS); y--) {
    const text = buffer.getLine(y)?.translateToString(true) ?? '';
    const first = text.trimStart()[0];
    if (first && marks.includes(first) && RULE_ROW.test(buffer.getLine(y - 1)?.translateToString(true) ?? '')) return true;
  }
  return false;
}
