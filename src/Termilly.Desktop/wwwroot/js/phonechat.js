// @ts-check
// What another Termilly computer needs for the Chat view of a terminal here (js/chatagent.js there): which agent runs
// in it, its session (the lines come by Phone/PcChats.cs) and what it last reported. Only while Settings › Remote ›
// Prompt history lets computers see what the agents were asked.

import { state, runningAgent, runsClaude } from './store.js';
import { agentKind } from './agentkinds.js';

/**
 * @typedef {Pick<AgentInfo, 'state' | 'event' | 'tool' | 'target' | 'message' | 'reason' | 'asked' | 'askedAt'>} ChatReport
 * @typedef {{ kind: string, session: string | null, report: ChatReport | null }} ChatAgent
 */

/** @param {AgentInfo} a @returns {ChatReport} */
const reportOf = a => ({
  state: a.state, event: a.event ?? null, tool: a.tool ?? null, target: a.target ?? null, message: a.message ?? null,
  reason: a.reason ?? null, asked: a.asked ?? null, askedAt: a.askedAt ?? null,
});

/** @param {Tab} tab @returns {ChatAgent | null} */
export function chatForComputers(tab) {
  const kind = runningAgent(tab);
  if (!kind || !agentKind(kind).compact || !state.settings.phone?.sharePrompts) return null;
  return { kind, session: tab.agent?.session ?? tab.start?.resumeSession ?? null, report: runsClaude(tab) && tab.agent ? reportOf(tab.agent) : null };
}
