// @ts-check
// Makes the worktree a prompt goes to: an agent's first one, which moves the agent there (js/worksin.js), or a later one,
// which opens a new agent (js/sentprompts.js). Its branch is named after the prompt, the repository's set-up command runs
// in it, and a prompt that didn't get there isn't lost.

import { PAGE } from './protocol.js';
import { request } from './host.js';
import { state } from './store.js';
import { showToast } from './toasts.js';
import { AGENTS, agentOfCommand } from './agentkinds.js';
import { copyOut } from './textmenu.js';
import { setUp, setupCommand, SETUP_END } from './worktreesetup.js';
import { MOST_TRIES, branchOf, numbered, NAME_TAKEN, atLimit } from './worksinrules.js';

/**
 * How long the agent gets to be ready in its worktree, in ms: it asks first whether the new folder is trusted, and
 * waits for the user's answer.
 */
export const START_WAIT_MS = 600_000;
/** What a prompt that didn't get to its new agent is copied with. */
export const NOT_THERE = 'The new agent didn’t get your prompt. It is copied: paste it there.';
/** Who copied a prompt that couldn't be sent, as Clipboard shows it. */
const SOURCE = 'Prompt box';

/** Why no worktree can be made now: as many are in use as Settings allow; null when one can. */
export function worktreesFull() {
  const inUse = new Set([...state.tabs.values()].map(t => t.worktree?.path).filter(Boolean)).size;
  return atLimit(inUse, state.settings.agents.worktreeLimit) ? `${inUse} worktrees are in use, the most Settings allow.` : null;
}

/**
 * Makes the worktree a prompt names; a name that's taken is tried again with a number.
 * @param {string | null} folder
 * @param {string} prompt
 * @param {string | null} base the branch it starts from: what the workspace names, else the one checked out
 * @param {string | null} [changesFrom] the folder whose uncommitted files come along
 */
export async function makeWorktree(folder, prompt, base, changesFrom = null) {
  const branch = branchOf(prompt, state.settings.agents.branchNames);
  let made = await request(PAGE.worktreeCreate, { folder, branch, base, changesFrom });
  for (let n = 2; !made.ok && NAME_TAKEN.test(made.message) && n <= MOST_TRIES; n++) {
    made = await request(PAGE.worktreeCreate, { folder, branch: numbered(branch, n), base, changesFrom });
  }
  return made;
}

/**
 * Sets a new worktree up with its repository's command, when it has one (js/worktreesetup.js). A worktree the user
 * then didn't want is removed, with its branch: nothing was done in it. When the terminal the prompt came from was
 * closed meanwhile, the prompt is copied.
 * @param {Tab} tab the terminal the prompt came from: its chat shows the set-up
 * @param {{ repo: string, path: string, branch: string }} made
 * @param {string} prompt
 * @param {string} [copied] what's copied for the user then: the prompt with its pictures' files (js/picturecarry.js)
 * @returns {Promise<string>} one of SETUP_END
 */
export async function setUpWorktree(tab, made, prompt, copied = prompt) {
  const command = setupCommand(made.repo);
  const end = command ? await setUp(tab, made, command, prompt) : SETUP_END.go;
  if (end === SETUP_END.remove) {
    const gone = await request(PAGE.worktreeRemove, { repo: made.repo, path: made.path, branch: made.branch, deleteBranch: true, force: true });
    if (!gone.ok) showToast({ text: `The worktree couldn’t be removed: ${gone.message}` }, tab.view?.el.ownerDocument ?? document);
    return end;
  }
  if (end !== SETUP_END.closed && state.tabs.has(tab.id)) return end;
  keepPrompt(copied, 'The terminal was closed before the worktree was set up. Your prompt is copied.');
  return SETUP_END.closed;
}

/**
 * Copies a prompt its agent never got, and says so.
 * @param {string} prompt
 * @param {string} says
 * @param {Document} [doc] the window it's said in
 */
export function keepPrompt(prompt, says, doc) {
  copyOut(prompt, SOURCE);
  showToast({ text: says }, doc);
}

/**
 * What a new terminal of a profile types to start an agent; null when the profile starts that agent itself (Claude Code's).
 * @param {string | null | undefined} profile
 * @param {string | null} agent
 */
export function startsWith(profile, agent) {
  const starts = state.profiles.find(p => p.id === profile)?.startCommand;
  return !agent || agentOfCommand(starts) === agent ? null : AGENTS[agent].program;
}
