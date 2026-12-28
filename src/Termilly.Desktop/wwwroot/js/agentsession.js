// @ts-check
// The agent session a terminal holds, as it's kept: in the snapshot a restart brings back (snapshot.js) and in a
// closed terminal's history entry (panes.js), so that reopening it resumes the conversation (palette.js reopen).

import { resumableKind, SESSION_ID } from './agentkinds.js';
import { AGENT_KIND, AGENT_STATE, HOOK_EVENT } from './constants.js';

/** The states only a session that had a turn reports. @type {ReadonlySet<string>} */
export const HAD_TURN = new Set([AGENT_STATE.working, AGENT_STATE.needsInput, AGENT_STATE.done, AGENT_STATE.error]);

/** @typedef {{ agentSession: string, agentKind: string, agentFolder: string | null }} KeptAgentSession */
/** @typedef {{ session: string, kind: string, folder: string | null }} AgentSessionToResume */

/**
 * The conversation another agent takes over just now (js/handover.js): until it has the work, that one is the terminal's,
 * whatever the new agent says.
 * @param {Tab} tab
 * @returns {KeptAgentSession | null}
 */
function handedSessionOf(tab, saving = false) {
  const talk = tab.handing?.talk ?? (saving ? tab.handoverRecovery?.talk : null);
  return talk ? { agentSession: talk.session, agentKind: talk.agent, agentFolder: talk.folder } : null;
}

/**
 * The session a terminal holds, in a kept entry's fields, or null: its running agent's, a hibernated one's, or one
 * still waiting to resume (its shell hasn't shown a prompt yet).
 * @param {Tab} tab
 * @returns {KeptAgentSession | null}
 */
export function agentSessionOf(tab) {
  const handed = handedSessionOf(tab);
  if (handed) return handed;
  const session = tab.agent?.session ?? tab.hibernated?.session ?? tab.start?.resumeSession;
  if (!session || !SESSION_ID.test(session)) return null;
  // The agent and folder of the session kept, from the same place as the session.
  const from = tab.agent?.session ? tab.agent : tab.hibernated?.session ? tab.hibernated : null;
  const kind = (from ? from.kind : tab.start?.resumeKind) ?? AGENT_KIND.claude;
  const folder = tab.agent?.folder ?? tab.hibernated?.folder ?? tab.start?.resumeFolder ?? null;
  return { agentSession: session, agentKind: kind, agentFolder: folder };
}

/**
 * Whether an agent's session is still one without a conversation after a report: a new one (its start hook says so, not
 * one brought back) that hasn't had a turn. Claude Code saves nothing for it, so it can't be resumed.
 * @param {AgentInfo | null | undefined} before the terminal's agent until now
 * @param {{ state: string, session?: string | null, event?: string | null, fresh?: boolean }} report
 */
export function startsUnused(before, report) {
  const same = (report.session ?? before?.session) === before?.session;
  // Reports can come out of order: a start heard after its first turn changes nothing.
  if (HAD_TURN.has(report.state) || (same && before?.hadTurn)) return false;
  if (report.event === HOOK_EVENT.sessionStart) return !!report.fresh;
  return same && !!before?.unused;
}

/**
 * What a restart brings back of a terminal's agent session: none for a new one that never had a turn.
 * @param {Tab} tab
 */
export const restartAgentSessionOf = tab => handedSessionOf(tab, true) ?? (tab.agent?.session && tab.agent.unused ? null : agentSessionOf(tab));

/**
 * What a closing terminal keeps of its agent's session: none for a new agent that never had a turn, as there's no
 * conversation yet to resume. A resumed one has it, before its next turn too.
 * @param {Tab} tab
 */
export function closedAgentSessionOf(tab) {
  const previous = handedSessionOf(tab, true);
  if (previous) return previous;
  if (tab.agent?.session && !tab.agent.hadTurn && tab.agent.session !== tab.resumedSession) return null;
  return agentSessionOf(tab);
}

/**
 * A kept session read back, or null when it can't be resumed: Claude Code when the agent isn't said (all were,
 * before Codex); a folder with control characters in it is left out.
 * @param {{ agentSession?: unknown, agentKind?: unknown, agentFolder?: unknown }} saved
 * @returns {AgentSessionToResume | null}
 */
export function savedAgentSession(saved) {
  const { agentSession: session, agentFolder: folder } = saved;
  if (typeof session !== 'string' || !SESSION_ID.test(session)) return null;
  const kind = resumableKind(typeof saved.agentKind === 'string' ? saved.agentKind : null);
  if (!kind) return null;
  return { session, kind, folder: typeof folder === 'string' && folder && !/[\x00-\x1f\x7f]/.test(folder) ? folder : null };
}
