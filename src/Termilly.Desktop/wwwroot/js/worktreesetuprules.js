// @ts-check
// A repository's set-up command (research/mockups/worktrees, Set-up): run in a new worktree before its agent starts.
// Where the command is kept, and what its card says and offers as it runs, fails or is stopped. Rules only: no page.

import { WINDOWS_PATH, plain } from './statusplace.js';
import { STATE_WORD } from './statewords.js';

/** How a set-up stands: running, done (the agent starts), failed (its code says how) or stopped by the user. */
export const SETUP = Object.freeze({ running: 'running', done: 'done', failed: 'failed', stopped: 'stopped' });

/**
 * What the card offers. While it runs: skip the rest (the agent starts now) or stop it. After it failed or was
 * stopped: start the agent anyway, run it again, or remove the worktree (the prompt goes back into the box).
 */
export const ACTION = Object.freeze({ skip: 'skip', stop: 'stop', start: 'start', again: 'again', remove: 'remove' });

/** The buttons' words; "start" names the agent (startLabel). */
export const ACTION_LABEL = Object.freeze({
  [ACTION.skip]: 'Skip the rest', [ACTION.stop]: 'Stop', [ACTION.again]: 'Run it again', [ACTION.remove]: 'Remove the worktree',
});

/** @param {string} agent the agent's short name */
export const startLabel = agent => `Start ${agent} anyway`;

/**
 * The key a repository's command is kept under: its folder, written one way.
 * @param {string} repo
 */
export const repoKey = repo => (WINDOWS_PATH.test(repo) ? plain(repo).toLowerCase() : plain(repo));

/**
 * A repository's set-up command, or '' when it has none.
 * @param {Record<string, string> | null | undefined} commands
 * @param {string} repo
 */
export const commandFor = (commands, repo) => (Object.entries(commands ?? {}).find(([folder]) => repoKey(folder) === repoKey(repo))?.[1] ?? '').trim();

/**
 * The commands with a repository's set (a blank one removes it). The map given stays as it is.
 * @param {Record<string, string> | null | undefined} commands
 * @param {string} repo
 * @param {string} command
 */
export function withCommand(commands, repo, command) {
  // However the repository's key was written before, it is written one way now.
  const next = Object.fromEntries(Object.entries(commands ?? {}).filter(([folder]) => repoKey(folder) !== repoKey(repo)));
  if (command.trim()) next[repoKey(repo)] = command.trim();
  return next;
}

/**
 * How a command ended, from the host's answer.
 * @param {{ ok?: boolean, exitCode?: number, stopped?: boolean }} answer
 */
export function ended(answer) {
  if (answer.ok && answer.stopped) return SETUP.stopped;
  return answer.ok && answer.exitCode === 0 ? SETUP.done : SETUP.failed;
}

const WHILE_RUNNING = Object.freeze([ACTION.skip, ACTION.stop]);
const USERS_CALL = Object.freeze([ACTION.start, ACTION.again, ACTION.remove]);

/**
 * What the card offers in a state.
 * @param {string} state
 * @returns {readonly string[]}
 */
export const actionsOf = state => (state === SETUP.running ? WHILE_RUNNING : state === SETUP.done ? [] : USERS_CALL);

/**
 * How it stands, at the card's end: how long it has run, the code it failed with, or that it was stopped.
 * @param {{ state: string, elapsed?: string, exitCode?: number }} at
 */
export function stateText({ state, elapsed, exitCode }) {
  if (state === SETUP.running) return elapsed ?? '';
  if (state === SETUP.stopped) return STATE_WORD.stopped;
  return exitCode === undefined ? 'didn’t start' : `exit ${exitCode}`;
}

/** The card's first words in a state. */
export const TITLE = Object.freeze({ [SETUP.running]: 'Setting up the worktree', [SETUP.failed]: 'Set-up failed', [SETUP.stopped]: 'Set-up stopped' });

/**
 * What the card says under its title, while it waits for the agent.
 * @param {string} agent the agent's short name
 */
export const waitsNote = agent => `${agent} gets your prompt when this is done.`;
