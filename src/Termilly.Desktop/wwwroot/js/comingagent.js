// @ts-check
// The agent on its way in a terminal another one started: known from the command it was opened with, so its row shows
// that agent from the start, not its shell first.

import { agentOfCommand } from './agentkinds.js';
import { starterOf } from './focusviewrules.js';

/** An agent whose command was typed this long ago and that still isn't seen running isn't on its way any more. */
const TYPED_MAX_MS = 30_000;

/**
 * The start command typed a moment ago, until a command ends after it: over SSH, or with the cover sent away by Esc,
 * nothing else says the agent is loading.
 * @param {Tab} tab
 */
function justTyped(tab) {
  const typed = tab.start?.typed;
  if (!typed || Date.now() - typed.at > TYPED_MAX_MS) return null;
  return (tab.lastCommand?.startedAt ?? 0) < typed.at ? typed.command : null;
}

/**
 * The agent a child terminal is starting or resuming (one of AGENT_KIND): its command still waits for the prompt, or the
 * agent loads. Null for a terminal nobody started, and once the agent didn't start.
 * @param {Tab} tab
 * @returns {string | null}
 */
export function comingAgent(tab) {
  if (tab.exited || !starterOf(tab)) return null;
  return tab.resuming?.kind ?? agentOfCommand(tab.start?.command) ?? agentOfCommand(justTyped(tab));
}
