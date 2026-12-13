// @ts-check
// Codex offers an update as it starts; "Update now" installs it and ends Codex with "Please restart Codex.". Termilly
// starts it again with the command that ran it (a resumed session resumes again), once: a Codex it started again that
// ends so too is left for the user, so one that says so on every start can't loop. This is when; codexrestart.js
// does it.
import { agentOfCommand } from './agentkinds.js';
import { AGENT_KIND } from './constants.js';

/** What Codex prints last as it ends after a good update (0.177). */
const UPDATED = /Update ran successfully!\s*Please restart Codex\.?$/;
/** More than one command on the line: typed again, all of them would run again. */
const SEVERAL = /[;&|\n`]|\$\(/;
/** Codex's commands that never show the update offer: only Codex itself, maybe resuming a session, does. */
const NOT_THE_APP = new Set(['exec', 'e', 'login', 'logout', 'mcp', 'mcp-server', 'app-server', 'apply', 'a', 'completion', 'debug', 'sandbox', 'cloud', 'features', '--version', '-V', '--help', '-h', 'help']);

/**
 * The command to start Codex again with, or null: the command that ended was Codex itself and nothing else, it ended
 * well, its output's last line says it updated, and it wasn't Codex started again already.
 * @param {{ command: string, lines: string[], exitCode: number | null, startedAgain: boolean }} ended
 *   lines: the command's own output; startedAgain: Termilly typed this command after an update
 */
export function restartCommand({ command, lines, exitCode, startedAgain }) {
  const words = command.trim().split(/\s+/);
  if (agentOfCommand(command) !== AGENT_KIND.codex || exitCode || startedAgain) return null;
  if (SEVERAL.test(command) || NOT_THE_APP.has(words[1] ?? '')) return null;
  const last = lines.map(line => line.trim()).filter(Boolean).at(-1) ?? '';
  return UPDATED.test(last) ? command.trim() : null;
}

/**
 * A command's output lines, from where it started to the cursor, each line whole (rows the terminal wrapped joined).
 * @param {any} term xterm
 * @param {{ outputMarker?: any, outputOffset?: number }} run
 */
export function outputLines(term, run) {
  const buffer = term.buffer.active;
  if (!run.outputMarker || run.outputMarker.isDisposed) return [];
  const end = buffer.baseY + buffer.cursorY;
  /** @type {string[]} */
  const lines = [];
  for (let y = run.outputMarker.line + (run.outputOffset ?? 0); y <= end; y++) {
    const line = buffer.getLine(y);
    if (!line) continue;
    const text = line.translateToString(true);
    if (line.isWrapped && lines.length) lines[lines.length - 1] += text;
    else lines.push(text);
  }
  return lines;
}
