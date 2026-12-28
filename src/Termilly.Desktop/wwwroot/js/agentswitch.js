// @ts-check
// Another agent in a terminal, in place of the one there (js/handover.js): that one ends, its shell stays, and the other
// is started in it; or the first one comes back, with its conversation.

import { state, persist, profileOf, resumeAgentCommand, runningAgent } from './store.js';
import { agentKind } from './agentkinds.js';
import { modelWords } from './agentmodelwords.js';
import { commandLine, withVariable } from './quoting.js';
import { typeAtPrompt, prepareStart } from './terminals.js';
import { screenStill } from './longprompt.js';
import { forgetUsage } from './claudeusage.js';
import { startsOnPick } from './modelpicker.js';
import { startsAnew } from './compact.js';

/** @typedef {import('./worktreereviewrules.js').AgentPick} AgentPick */
/** @typedef {import('./chatsummary.js').Talk} Talk */

/** The shell is at its prompt again once nothing was drawn for this long; waited for this long at most. */
const SHELL_STILL_MS = 400;
const SHELL_MOST_MS = 5000;
/** How long the agent's program gets to show up, and how often it's looked at. */
const PROGRAM_MS = 60_000;
/** One called off as it starts still shows up: it can only be ended once it's there. */
const CALLED_OFF_MS = 10_000;
const LOOK_MS = 250;

/** @param {Tab} tab */
const shellOf = tab => {
  const profile = profileOf(tab);
  return profile?.shellIcon ?? profile?.icon;
};

/**
 * Types a command that starts an agent into the shell the last one left.
 * @param {Tab} tab
 * @param {string} agent
 * @param {string} command
 * @param {() => boolean} wanted
 * @returns {Promise<boolean>} whether its program runs
 */
async function start(tab, agent, command, wanted) {
  await screenStill(tab, SHELL_STILL_MS, SHELL_MOST_MS);
  if (!state.tabs.has(tab.id) || tab.exited || runningAgent(tab) || !wanted()) return false;
  // What was known of the last one isn't this one's.
  forgetUsage(tab);
  startsOnPick(tab, { agent, model: '', effort: '' });
  startsAnew(tab);
  typeAtPrompt(tab, command);
  let until = Date.now() + PROGRAM_MS;
  for (let waits = true; Date.now() < until; await new Promise(resolve => setTimeout(resolve, LOOK_MS))) {
    if (waits && !wanted()) {
      waits = false;
      until = Date.now() + CALLED_OFF_MS;
    }
    if (!state.tabs.has(tab.id) || tab.exited) return false;
    if (runningAgent(tab) === agent) return true;
  }
  return false;
}

/**
 * Starts another agent where the last one left.
 * @param {Tab} tab
 * @param {AgentPick} pick
 * @param {string | null} variable set to 1 for it, and for its shell after a restart
 * @param {() => boolean} wanted
 */
export async function startOther(tab, pick, variable, wanted) {
  const shell = shellOf(tab);
  const command = commandLine([agentKind(pick.agent).program, ...modelWords(pick.agent, pick)], shell);
  // The last one's session is no longer the one a restart brings back.
  prepareStart(tab, { resumeSession: null, resumeKind: null, resumeFolder: null });
  tab.resumedSession = tab.resumingSession = null;
  if (variable) tab.env = { ...tab.env, [variable]: '1' };
  persist();
  if (!await start(tab, pick.agent, variable ? withVariable(variable, '1', command, shell) : command, wanted)) return false;
  startsOnPick(tab, pick);
  return true;
}

/**
 * Brings an agent back where another was to start: in its conversation, or new when it had none.
 * @param {Tab} tab
 * @param {string} agent
 * @param {Talk | null} talk
 */
export async function bringAgentBack(tab, agent, talk) {
  const resume = talk && resumeAgentCommand(talk.session, agent);
  if (resume) prepareStart(tab, { resumeSession: talk.session, resumeKind: agent, resumeFolder: talk.folder });
  return start(tab, agent, resume || agentKind(agent).program, () => true);
}
