// @ts-check
// Codex offers an update as it starts; "Update now" installs it and ends Codex with "Please restart Codex.". Termilly
// starts it again with the command that ran it (a resumed session resumes again), once: a Codex it started again that
// ends so too is left for the user, so one that says so on every start can't loop. This is when; codexrestart.js
// does it.
import { agentOfCommand, agentKind } from './agentkinds.js';

/** What Codex prints last as it ends after a good update (0.177); a space where a narrow terminal wrapped it is lost. */
const UPDATED = /Update\s*ran\s*successfully!\s*Please\s*restart\s*Codex\.?$/;
/** Rows read up to the cursor: Codex's last line is among them, wrapped or not. */
const LAST_ROWS = 12;
/** More than Codex on the line (other commands, redirects, a comment): typed again, all of it would run again. */
const SEVERAL = /[;&|\n`<>#]|\$\(/;
/** Codex's commands that never show the update offer: only Codex itself, maybe resuming a session, does. */
const NOT_THE_APP = new Set(['exec', 'e', 'login', 'logout', 'mcp', 'mcp-server', 'app-server', 'apply', 'a', 'completion', 'debug', 'sandbox', 'cloud', 'features', '--version', '-V', '--help', '-h', 'help']);

/**
 * The command to start Codex again with, or null: the command that ended was Codex itself and nothing else, it ended
 * well, its output's last line says it updated, and it wasn't Codex started again already.
 * @param {{ command: string, lines: string[], exitCode: number | null, startedAgain: boolean }} ended
 *   lines: the terminal's last lines as it ended; startedAgain: Termilly typed this command after an update
 */
export function restartCommand({ command, lines, exitCode, startedAgain }) {
  const words = command.trim().split(/\s+/);
  const agent = agentOfCommand(command);
  if (!agent || !agentKind(agent).restartsAfterUpdate || exitCode || startedAgain) return null;
  if (SEVERAL.test(command) || NOT_THE_APP.has(words[1] ?? '')) return null;
  const last = lines.map(line => line.trim()).filter(Boolean).at(-1) ?? '';
  return UPDATED.test(last) ? command.trim() : null;
}

/**
 * The last lines up to a terminal's cursor as a command ends, each whole (rows the terminal wrapped joined). Not from
 * the mark where its output began: Codex wipes the screen and scrollback as it starts, and that mark goes, or is moved
 * to the bottom. Only the last line counts (restartCommand), and that one is the command's own.
 * @param {any} term xterm
 */
export function lastLines(term) {
  const buffer = term.buffer.active;
  const end = buffer.baseY + buffer.cursorY;
  /** @type {string[]} */
  const lines = [];
  for (let y = Math.max(0, end - LAST_ROWS); y <= end; y++) {
    const line = buffer.getLine(y);
    if (!line) continue;
    const text = line.translateToString(true);
    if (line.isWrapped && lines.length) lines[lines.length - 1] += text;
    else lines.push(text);
  }
  return lines;
}
