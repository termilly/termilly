// @ts-check
// Codex offers an update as it starts; "Update now" installs it and ends Codex with "Please restart Codex.". Termilly
// starts it again with the command that ran it (a resumed session resumes again), once: a second update right after
// is left for the user, so a Codex that says so on every start can't loop. This is when; codexrestart.js does it.
import { agentOfCommand } from './agentkinds.js';
import { AGENT_KIND } from './constants.js';

/** What Codex prints as it ends after a good update (0.177). */
const UPDATED = /Update ran successfully!\s*Please restart Codex/;
/** Rows above the cursor read for it: npm's notices may come before it, nothing comes after it. */
const ROWS_READ = 12;
/** A Codex started again less than this ago isn't started again. */
export const RESTART_GAP_MS = 60_000;

/**
 * The command to start Codex again with, or null: the command that ended was Codex, it ended well, and its last
 * lines say it updated itself.
 * @param {{ command: string, lines: string[], exitCode: number | null, now: number, lastRestart: number | null }} ended
 */
export function restartCommand({ command, lines, exitCode, now, lastRestart }) {
  if (agentOfCommand(command) !== AGENT_KIND.codex || exitCode) return null;
  if (lastRestart !== null && now - lastRestart < RESTART_GAP_MS) return null;
  return UPDATED.test(lines.join('\n')) ? command.trim() : null;
}

/**
 * The last rows up to a terminal's cursor, each line whole (rows the terminal wrapped joined).
 * @param {any} term xterm
 */
export function lastLines(term) {
  const buffer = term.buffer.active;
  const end = buffer.baseY + buffer.cursorY;
  /** @type {string[]} */
  const lines = [];
  for (let y = Math.max(0, end - ROWS_READ); y <= end; y++) {
    const line = buffer.getLine(y);
    if (!line) continue;
    const text = line.translateToString(true);
    if (line.isWrapped && lines.length) lines[lines.length - 1] += text;
    else lines.push(text);
  }
  return lines;
}
